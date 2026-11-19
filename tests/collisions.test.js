import { describe, expect, it } from 'vitest';
import { COLLISION, DT, KART_TYPES, RESPAWN, TRACK_GEN } from '../src/config/tuning.js';
import { createRng } from '../src/core/rng.js';
import { collideKarts } from '../src/physics/collisions.js';
import { stepKart } from '../src/physics/kartPhysics.js';
import { createKartState } from '../src/physics/kartState.js';
import { createRaceSim } from '../src/race/raceSim.js';
import { createRespawnRecord, resetRespawnRecord, updateRespawn } from '../src/race/respawn.js';
import { FINAL_TRACK } from '../src/track/trackData.js';
import { buildTrackSamples, samplePose } from '../src/track/trackGeometry.js';
import { createTrackLayout } from '../src/track/trackLayout.js';
import { createTrackQuery } from '../src/track/trackQuery.js';

const samples = buildTrackSamples(FINAL_TRACK);
const query = createTrackQuery(samples);
const layout = createTrackLayout(samples, FINAL_TRACK);
const L = samples.length;
const info = () => ({ onAsphalt: true, index: 0, lateral: 0, offset: 0, s: 0, lx: 0, lz: 0 });
const input = (throttle, steer = 0, brake = 0) => ({ throttle, brake, steer, drift: false });

/** Kart na reta principal (s = 40 m), deslocado e girado `angle` rad (+ = para a esquerda), a `speed`. */
function kartOnStraight(type, lateral, angle, speed) {
  const p = samplePose(samples, 40, lateral);
  const s = createKartState({ type, x: p.x, z: p.z, heading: p.heading + angle });
  s.velocity.set(Math.sin(s.heading) * speed, 0, Math.cos(s.heading) * speed);
  s.forwardSpeed = speed;
  return s;
}

const speedOf = (s) => Math.hypot(s.velocity.x, s.velocity.z);

describe('guard rail', () => {
  it.each(['sport', 'sedan'])('%s nao atravessa o rail, nem batendo de frente', (type) => {
    const r = KART_TYPES[type].collisionRadius;
    const s = kartOnStraight(type, 0, 0.9, 25); // ~50 graus para a esquerda, direto no rail
    const out = info();
    let hits = 0;
    for (let i = 0; i < 240; i++) {
      stepKart(s, input(1, 0), query);
      if (s.hitWall) hits++;
      query.surfaceAt(s.position.x, s.position.z, s.trackIndex, out);
      expect(Math.abs(out.offset)).toBeLessThanOrEqual(TRACK_GEN.railOffset - r + 0.02);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it('batida forte perde muita velocidade e a componente normal volta (quica)', () => {
    const s = kartOnStraight('sport', 3, 0.9, 25);
    const out = info();
    let before = 0;
    for (let i = 0; i < 120 && !s.hitWall; i++) {
      before = speedOf(s);
      stepKart(s, input(0), query);
    }
    expect(s.hitWall).toBe(true);
    expect(s.impactSpeed).toBeGreaterThan(10);
    expect(speedOf(s)).toBeLessThan(0.75 * before);
    // velocidade agora aponta para dentro da pista (offset diminuindo)
    query.surfaceAt(s.position.x, s.position.z, s.trackIndex, out);
    const o0 = out.offset;
    stepKart(s, input(0), query);
    query.surfaceAt(s.position.x, s.position.z, s.trackIndex, out);
    expect(out.offset).toBeLessThan(o0);
  });

  it('raspar de leve: escorrega ao longo do rail sem contar batida e sem perder muita velocidade', () => {
    const s = kartOnStraight('sport', 5, 0.05, 25);
    const v0 = speedOf(s);
    let hits = 0;
    for (let i = 0; i < 60; i++) {
      stepKart(s, input(0), query);
      if (s.hitWall) hits++;
    }
    expect(hits).toBe(0);
    expect(speedOf(s)).toBeGreaterThan(0.85 * v0);
  });

  it('no meio da pista nada acontece (o passo e o mesmo de antes)', () => {
    const s = kartOnStraight('sport', 0, 0, 20);
    for (let i = 0; i < 180; i++) {
      stepKart(s, input(1), query);
      expect(s.hitWall).toBe(false);
    }
  });
});

describe('kart x kart', () => {
  function pair(gap, va, vb) {
    const a = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
    const b = createKartState({ type: 'sedan', x: 0, z: gap, heading: Math.PI });
    a.velocity.set(0, 0, va);
    b.velocity.set(0, 0, vb);
    return [a, b];
  }

  it('de frente: separa, conserva o momento e devolve a velocidade com restituicao', () => {
    const [a, b] = pair(3, 10, -10);
    const p0 = a.velocity.z + b.velocity.z;
    collideKarts([a, b]);
    // capsulas: nariz com nariz (halfSpan + raio de cada um)
    const ka = KART_TYPES.sport, kb = KART_TYPES.sedan;
    const minGap = ka.collisionHalfSpan + kb.collisionHalfSpan + ka.collisionRadius + kb.collisionRadius;
    expect(b.position.z - a.position.z).toBeCloseTo(minGap, 6);
    expect(a.velocity.z + b.velocity.z).toBeCloseTo(p0, 9);
    expect(b.velocity.z - a.velocity.z).toBeCloseTo(20 * COLLISION.kartRestitution, 6);
    expect(a.hitKart && b.hitKart).toBe(true);
  });

  it('se afastando ou longe: nada muda', () => {
    const [a, b] = pair(3, -5, 5);
    collideKarts([a, b]);
    expect(a.velocity.z).toBe(-5);
    expect(a.hitKart).toBe(false);
    const [c, d] = pair(20, 10, -10);
    collideKarts([c, d]);
    expect(c.position.z).toBe(0);
    expect(d.position.z).toBe(20);
  });

  it('lado a lado encostando de leve nao conta batida', () => {
    const a = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
    const b = createKartState({ type: 'sport', x: 1.7, z: 0.5, heading: 0 });
    a.velocity.set(0.5, 0, 20);
    b.velocity.set(0, 0, 20);
    collideKarts([a, b]);
    expect(Math.hypot(b.position.x - a.position.x, b.position.z - a.position.z)).toBeGreaterThan(1.7);
    expect(a.hitKart).toBe(false);
  });

  it('dois karts acelerando um contra o outro nunca ficam sobrepostos', () => {
    const asphalt = { surfaceAt: (_x, _z, _h, out) => Object.assign(out, { onAsphalt: true, index: 0 }) };
    const a = createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
    const b = createKartState({ type: 'sedan', x: 0.4, z: 40, heading: Math.PI });
    let hit = false;
    for (let i = 0; i < 240; i++) {
      stepKart(a, input(1), asphalt);
      stepKart(b, input(1), asphalt);
      collideKarts([a, b]);
      hit ||= a.hitKart;
      expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)).toBeGreaterThan(1.8);
    }
    expect(hit).toBe(true);
  });
});

describe('regra de respawn', () => {
  const kart = () => createKartState({ type: 'sport', x: 0, z: 0, heading: 0 });
  function record(s) {
    const rec = createRespawnRecord();
    resetRespawnRecord(rec, layout, s);
    return rec;
  }
  const at = (s, onAsphalt = true, offset = 0) => ({ onAsphalt, s: ((s % L) + L) % L, offset });

  it('fora do asfalto por offTrackTime -> respawn no ultimo ponto alcancado, parado e alinhado', () => {
    const rec = record(100);
    const s = kart();
    s.velocity.set(3, 0, 3);
    const steps = Math.ceil(RESPAWN.offTrackTime / DT);
    let reason = '';
    for (let i = 0; i < steps && !reason; i++) reason = updateRespawn(rec, s, input(1), at(110, false), layout, [s]);
    expect(reason).toBe('offtrack');
    const k = rec.respawnIndex;
    expect(layout.respawns.s[k]).toBeLessThanOrEqual(110);
    expect(110 - layout.respawns.s[k]).toBeLessThan(L / layout.respawns.count + 1e-9);
    expect(s.position.x).toBeCloseTo(layout.respawns.x[k], 9);
    expect(s.position.z).toBeCloseTo(layout.respawns.z[k], 9);
    expect(s.heading).toBe(layout.respawns.heading[k]);
    expect(speedOf(s)).toBe(0);
    expect(rec.offTrackTime).toBe(0);
  });

  it('preso (acelerando sem andar) por stuckTime -> respawn; parado sem input nunca', () => {
    const rec = record(300);
    const s = kart();
    for (let i = 0; i < 600; i++) expect(updateRespawn(rec, s, input(0), at(300), layout, [s])).toBe('');
    let reason = '';
    let n = 0;
    while (!reason && n < 600) {
      reason = updateRespawn(rec, s, input(1), at(300), layout, [s]);
      n++;
    }
    expect(reason).toBe('stuck');
    expect(n * DT).toBeCloseTo(RESPAWN.stuckTime, 1);
  });

  it('andando para tras ao longo da pista por wrongWayTime -> respawn', () => {
    const rec = record(500);
    const s = kart();
    s.velocity.set(0, 0, 5);
    let reason = '';
    let pos = 500;
    for (let i = 0; i < 600 && !reason; i++) {
      pos -= 5 * DT; // 5 m/s para tras
      reason = updateRespawn(rec, s, input(0, 0, 1), at(pos), layout, [s]);
    }
    expect(reason).toBe('wrongway');
    expect(layout.respawns.s[rec.respawnIndex]).toBeLessThanOrEqual(500);
  });

  it('progresso so anda para frente e de pouco em pouco (atalho nao "alcanca" pontos)', () => {
    const rec = record(200);
    const s = kart();
    const k0 = rec.respawnIndex;
    updateRespawn(rec, s, input(1), at(400), layout, [s]); // pulou 200 m de uma vez
    expect(rec.respawnIndex).toBe(k0);
    updateRespawn(rec, s, input(1), at(150), layout, [s]); // para tras
    expect(rec.respawnIndex).toBe(k0);
    for (let x = 200; x <= 400; x += 1) updateRespawn(rec, s, input(1), at(x), layout, [s]);
    expect(layout.respawns.s[rec.respawnIndex]).toBeLessThanOrEqual(400);
    expect(400 - layout.respawns.s[rec.respawnIndex]).toBeLessThan(L / layout.respawns.count);
  });

  it('pedido manual (R); com outro kart no ponto, o respawn vai para o lado', () => {
    const rec = record(600);
    const s = kart();
    const other = kart();
    const k = rec.respawnIndex;
    other.position.set(layout.respawns.x[k], 0, layout.respawns.z[k]);
    rec.requested = true;
    expect(updateRespawn(rec, s, input(0), at(600), layout, [s, other])).toBe('manual');
    expect(Math.hypot(s.position.x - other.position.x, s.position.z - other.position.z)).toBeCloseTo(RESPAWN.sideOffset, 6);
    expect(rec.count).toBe(1);
  });

  it('grid: o progresso inicial e o ponto atras da vaga (antes da linha)', () => {
    const rec = record(layout.grid[3].s);
    expect(layout.respawns.s[rec.respawnIndex]).toBeLessThanOrEqual(layout.grid[3].s);
  });
});

describe('simulacao da corrida', () => {
  function run(seed) {
    const sim = createRaceSim({
      query,
      layout,
      entries: ['sport', 'sedan', 'sport', 'sedan'].map((type, slot) => ({ type, slot })),
    });
    const rng = createRng(seed);
    let walls = 0, karts = 0, respawns = 0;
    for (let i = 0; i < 1800; i++) {
      if (i % 30 === 0) {
        for (const k of sim.karts) {
          k.input.throttle = rng() < 0.85 ? 1 : 0;
          k.input.brake = rng() < 0.1 ? 1 : 0;
          k.input.steer = Math.round(rng() * 2 - 1);
          k.input.drift = rng() < 0.3;
        }
      }
      sim.step();
      for (const k of sim.karts) {
        walls += k.state.hitWall ? 1 : 0;
        karts += k.state.hitKart ? 1 : 0;
        respawns += k.respawn.respawned ? 1 : 0;
      }
    }
    return { sim, walls, karts, respawns };
  }

  it('deterministica: mesma seed de inputs = mesmo estado de todos os karts (com batidas e respawns)', () => {
    const a = run(7);
    const b = run(7);
    expect(a.walls).toBeGreaterThan(0);
    expect(a.walls).toBe(b.walls);
    expect(a.karts).toBe(b.karts);
    expect(a.respawns).toBe(b.respawns);
    a.sim.karts.forEach((k, i) => {
      expect(k.state).toEqual(b.sim.karts[i].state);
      expect(k.respawn).toEqual(b.sim.karts[i].respawn);
    });
  });

  it('com inputs aleatorios ninguem sai de dentro dos rails', () => {
    const { sim } = run(11);
    const out = info();
    for (const k of sim.karts) {
      query.surfaceAt(k.state.position.x, k.state.position.z, -1, out);
      expect(Math.abs(out.offset)).toBeLessThan(TRACK_GEN.railOffset);
      expect(Number.isFinite(k.state.position.x + k.state.position.z + k.state.heading)).toBe(true);
    }
  });

  it('o grid comeca parado, sem sobreposicao e sem batidas', () => {
    const sim = createRaceSim({ query, layout, entries: [0, 1, 2, 3].map((slot) => ({ type: 'sedan', slot })) });
    for (let i = 0; i < 120; i++) sim.step();
    for (const k of sim.karts) {
      expect(speedOf(k.state)).toBe(0);
      expect(k.state.hitKart).toBe(false);
      expect(k.respawn.respawned).toBe('');
    }
  });
});
